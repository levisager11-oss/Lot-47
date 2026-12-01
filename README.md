# Lot 47

An auction where everyone knows something different. A game for [Toki](https://www.playtoki.app):
strange items go under the hammer, every bidder is told one secret about what a lot is really
worth, and at the end the biggest fortune wins. Online with 3 to 6 players, or alone against
computer bidders.

## The rules in short

- Everyone starts with 800 coins. Lots come up one by one; the last is always Lot 47, the showpiece.
- A lot has a catalogue estimate and six facts (age, condition, history, maker, material,
  rumours). Each fact moves the real value by a fixed share of the estimate.
- Each bidder is told one fact. Of the rest, one stays secret until the end and the others are
  printed in the catalogue for all.
- Bidding is live: anyone can raise at any moment, and every bid restarts the hammer (going once,
  going twice, sold).
- Once per lot a bidder may say something about it: the real clue, or a lie of the same kind.
  Faces are free.
- At the end every lot is laid open: its value, who knew what, who lied. Fortune = coins left +
  the real value of the lots bought.

## How it is built

| Part | Where |
| --- | --- |
| Items, facts, rules, computer bidders, room logic (shared by browser and server) | `src/shared/` |
| The game's screens (Preact + Vite) | `src/client/` |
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
white, so the game can lay them over its own paper. The auctioneer's lines (15 in English, 15 in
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
  and the number of auctions won to their own lists.
- Achievements: see `toki.json`.
- Play together: the game tells Toki its room code, reads `?room=CODE` from invite links and
  opens a room when Toki asks for one. Inside Toki it uses the player's Toki name.
- Pushes to `main` publish the game on Toki (`.github/workflows/toki.yml`).
