# Lot 47

An auction where everyone knows something different. A game for [Toki](https://www.playtoki.app):
strange items go under the hammer, every bidder is told one secret about what a lot is really
worth, and at the end the biggest fortune wins. Online with 3 to 6 players, or alone against
computer bidders.

## The rules in short

- Everyone starts with 800 coins. Lots come up one by one; the last is always Lot 47, the showpiece.
- A lot has a catalogue estimate and six facts, each of another kind (age, condition, history,
  maker, material, rumours, and since 2.0 papers, inside and market: a lot draws six of the nine).
  Each fact moves the real value by a fixed share of the estimate.
- Each bidder is told one fact. Of the rest, one stays secret until the end and the others are
  printed in the catalogue for all.
- Bidding is live: anyone can raise at any moment, and every bid restarts the hammer (going once,
  going twice, sold).
- Once per lot a bidder may say something about it: the real clue, or a lie of the same kind.
  Faces are free.
- At the end every lot is laid open: its value, who knew what, who lied. Fortune = coins left +
  the real value of the lots bought.

### New in 2.0

- **Kinds of rounds.** Two to four lots of every auction (never the first or Lot 47) are sold
  another way: **sealed bids** (one secret bid each, changeable for 17 s; the highest wins and pays
  it, the earlier on a tie), a **falling price** (starts at 1.8x the estimate and drops one raise
  every 0.65 s down to the opening bid; the first to call buys at the price of that moment) or a
  **mystery lot** (open bidding, but nothing is printed in the catalogue). `programme` and
  `fallPlan` in `src/shared/game.ts`; the computer bidders write an envelope at a share of their
  limit (`shade`) and call a falling price at another (`nerve`, `src/shared/bot.ts`).
- **Items, sets and rarities.** 66 items (24 new), each in one of twelve sets and common, rare or
  legendary (`ITEMS`, `SETS`, `RARITY_WEIGHT` in `src/shared/data.ts`). Rarer items come up less
  often. Every evening is built around one set (`g.theme`): three of its pieces are in the sale.
- **The collection book** (`src/client/collection.ts`, `src/client/gallery.tsx`): every lot a
  player wins is kept in `localStorage` with its best copy (value, price, facts, lot number, kind
  of round, day). A complete set gives a title and is worth a quarter more. The book's worth is
  kept once per day for the chart (60 points at most).
- **The first auction** starts with one tap (no rules page first) and uses open bidding only. Tips
  explain each step as it comes up (`tip` in `src/client/app.tsx`); a new kind of round is
  explained the first time it comes up. Alone, the clock waits while a tip is on screen.
- **Rooms and older games.** A 2.0 game says `v=2` when it connects. A room deals the new items,
  facts and rounds only when every person at the table has said so (`level` in
  `src/shared/room.ts`); a game from before 2.0 keeps getting classic auctions, dealt exactly as
  before. A 2.0 game playing with an older room server simply gets classic auctions.

## How it is built

| Part | Where |
| --- | --- |
| Items, facts, rules, computer bidders, room logic (shared by browser and server) | `src/shared/` |
| The game's screens (Preact + Vite) | `src/client/` |
| The collection book: its rules, and the gallery | `src/client/collection.ts`, `src/client/gallery.tsx` |
| Online rooms (Cloudflare Worker + Durable Object) | `server/worker.ts`, `wrangler.toml` |
| Pictures and the auctioneer's voice | `public/items/`, `public/faces/`, `public/voice/` |
| Toki details (title, achievements, high-score lists) | `toki.json` |

```bash
npm install
npm run server:dev   # the room server on localhost:8787
npm run dev          # the game on localhost:5173
npm test
```

`npm run build` writes the game to `dist/`. The address of the room server is set in
`.env.production` (`VITE_SERVER`); `npm run server:deploy` puts the server on Cloudflare.

`SIM=1 npx vitest run tests/balance.test.ts` plays thousands of auctions without a screen and
prints how often each computer bidder wins, to check changes to the rules or the bidders.

## The computer bidders

Six of them (`src/shared/bot.ts`), each with a way of bidding and a habit that gives them away.
The game doesn't tell players the habits; the notebook on the start screen counts what a player
has seen (how often a bidder's claims were lies, and which faces came with good or bad clues).

## Pictures and voice

The item pictures, the bidders' portraits and the cover were made with GPT Image 2.5 on ElevenLabs,
in one painted style on cream paper. `tools/pictures.py` cuts them to size and turns the paper
white, so the game can lay them over its own paper. The 24 items new in 2.0 were painted six to a
sheet (`python3 tools/pictures.py --sheet <sheet.png> <six names> public`). The sounds of the new
rounds (an envelope, the envelopes opened, a falling price, a call) are made in the browser like
the other effects. The auctioneer's lines (15 in English, 15 in
German) were made with ElevenLabs voices.

## Recording mode

For the promo videos made by toki-clips, `?record=1&scene=<0-4>&seed=<number>` shows a scene that
plays itself: the computer bidders plus a scripted player, twice as fast as a normal auction,
without sound, saved games or high scores. The same seed always gives the same scene. The scenes
are the end of an auction (0), a bidding war (1), a bluff (2), Lot 47 (3) and the reveal (4).
The code is in `src/client/record.ts` and `src/client/selfplay.ts` and is only loaded with
`record=1`; nothing changes for players.

## Toki

- High scores: the fortune at the end of an auction goes to the main list, the best single bargain
  and the number of auctions won to their own lists; the collection's worth to `collection` and its
  number of different pieces to `pieces` (whenever an auction added something).
- Achievements: see `toki.json` (29). They are sent from `finish` in `src/client/app.tsx` and from
  `toki.ts`; `first-bid` as soon as the player bids.
- Stats moments (`toki.event`, each counted once per player and day):

  | Name | When |
  | --- | --- |
  | `auction-started` | an auction begins (its first lot) |
  | `guide-start` | the player's very first auction begins |
  | `first-bid` | a bid (or a sealed bid) in the first auction |
  | `first-claim` | the player says something in the first auction |
  | `first-lot-won` | the player buys a lot in the first auction |
  | `first-auction-done` | the first auction is over |
  | `auction-2`, `auction-5` | the second and the fifth auction begin |
  | `round-sealed`, `round-falling`, `round-mystery` | a lot of that kind comes up |
  | `lot-47` | the last lot comes up |
  | `won`, `lost` | the auction is over |
  | `rare-won` | the player won a rare or legendary lot |
  | `set-complete` | an auction completed a set in the collection |
  | `collection-opened` | the collection is opened |
  | `room-opened`, `room-joined` | the player opens or joins an online room |
  | `online-auction` | an auction begins in a room with another person |

- Play together: the game tells Toki its room code, reads `?room=CODE` from invite links and
  opens a room when Toki asks for one. Inside Toki it uses the player's Toki name.
- Pushes to `main` publish the game on Toki (`.github/workflows/toki.yml`). The room server is
  not part of that: after a change in `src/shared/` or `server/`, deploy it with
  `npm run server:deploy` (older games keep working with it, see "Rooms and older games").
